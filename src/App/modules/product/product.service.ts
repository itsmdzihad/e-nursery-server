import httpStatus from "http-status";
import { Prisma } from "../../../generated/prisma/client.js";
import { prisma } from "../../config/db.config.js";
import AppError from "../../errors/AppError.js";

const createProduct = async (payload: any) => {
  const category = await prisma.category.findUnique({
    where: {
      id: payload.categoryId,
    },
  });

  if (!category) {
    throw new AppError(httpStatus.NOT_FOUND, "Category not found");
  }

  const basePrice = Math.min(
    ...payload.sizes.map((s: any) => Number(s.price)),
  );

  const data = await prisma.product.create({
    data: {
      name: payload.name,
      description: payload.description,
      images: payload.images,
      price: new Prisma.Decimal(basePrice),
      quantity: payload.sizes.reduce(
        (total: number, size: any) => total + Number(size.quantity),
        0,
      ),
      category: {
        connect: {
          id: payload.categoryId,
        },
      },
      sizes: {
        create: payload.sizes.map((size: any) => ({
          name: size.name,
          images: size.images,
          quantity: Number(size.quantity),
          price: new Prisma.Decimal(size.price),
        })),
      },
    },
    include: {
      sizes: true,
      category: true,
    },
  });
  return data;
};

const getAllProduct = async (query?: {
  page?: string;
  limit?: string;
  search?: string;
  categoryId?: string;
}) => {
  const search = query?.search?.trim();
  const categoryId = query?.categoryId?.trim();

  const where: Prisma.ProductWhereInput = {
    ...(categoryId && categoryId !== "all" ? { categoryId } : {}),
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { description: { contains: search, mode: "insensitive" } },
            { category: { name: { contains: search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  if (query?.page || query?.limit) {
    const page = Math.max(Number(query.page) || 1, 1);
    const limit = Math.min(Math.max(Number(query.limit) || 10, 1), 100);
    const skip = (page - 1) * limit;

    const [products, total] = await prisma.$transaction([
      prisma.product.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          sizes: true,
          category: true,
        },
      }),
      prisma.product.count({ where }),
    ]);

    return {
      meta: {
        page,
        limit,
        total,
        totalPage: Math.ceil(total / limit),
      },
      data: products,
    };
  }

  const data = await prisma.product.findMany({
    where,
    orderBy: { createdAt: "desc" },
    include: {
      sizes: true,
      category: true,
    },
  });

  return data;
};

const getProductById = async (id: string) => {
  const data = await prisma.product.findFirst({
    where: {
      id: id,
    },
    include: {
      sizes: true,
      category: true,
    },
  });

  if (!data) {
    throw new AppError(404, "product Not Found");
  }

  return data;
};

const deleteProductById = async (id: string) => {
  const data = await prisma.product.delete({
    where: {
      id,
    },
  });

  return data;
};

const updateProductById = async (id: string, payload: any) => {
  const { sizes, categoryId, images, ...productData } = payload;

  const data = await prisma.$transaction(async (tx) => {
    // Check product
    const existingProduct = await tx.product.findUnique({
      where: { id },
    });

    if (!existingProduct) {
      throw new AppError(404, "Product Not Found");
    }

    // Check category
    if (categoryId !== undefined) {
      const category = await tx.category.findUnique({
        where: {
          id: categoryId,
        },
      });

      if (!category) {
        throw new AppError(404, "Category Not Found");
      }
    }

    /*
     * Product images
     */
    let updatedImages = existingProduct.images;

    if (images !== undefined) {
      updatedImages = [...existingProduct.images];

      for (const image of images) {
        const index = updatedImages.indexOf(image.previous);

        if (index === -1) {
          throw new AppError(404, "Previous product image not found");
        }

        if (image.new) {
          updatedImages[index] = image.new;
        }
      }
    }

    // Update product
    await tx.product.update({
      where: {
        id,
      },
      data: {
        ...(productData.name !== undefined && {
          name: productData.name,
        }),

        ...(productData.description !== undefined && {
          description: productData.description,
        }),

        ...(images !== undefined && {
          images: updatedImages,
        }),

        ...(productData.price !== undefined && {
          price: new Prisma.Decimal(productData.price),
        }),

        ...(productData.quantity !== undefined && {
          quantity: Number(productData.quantity),
        }),

        ...(categoryId !== undefined && {
          category: {
            connect: {
              id: categoryId,
            },
          },
        }),
      },
    });

    /*
     * Sizes
     */
    if (sizes?.length) {
      await Promise.all(
        sizes.map(async (size: any) => {
          // Update size
          if (size.action === "update") {
            const existingSize = await tx.size.findUnique({
              where: {
                id: size.id,
              },
            });

            if (!existingSize) {
              throw new AppError(404, `Size with id ${size.id} not found`);
            }

            return tx.size.update({
              where: {
                id: size.id,
              },
              data: {
                ...(size.name !== undefined && {
                  name: size.name,
                }),

                ...(size.images !== undefined && {
                  images: size.images,
                }),

                ...(size.quantity !== undefined && {
                  quantity: Number(size.quantity),
                }),

                ...(size.price !== undefined && {
                  price: new Prisma.Decimal(size.price),
                }),
              },
            });
          }

          // Delete size
          if (size.action === "delete") {
            const existingSize = await tx.size.findUnique({
              where: {
                id: size.id,
              },
            });

            if (!existingSize) {
              throw new AppError(404, `Size with id ${size.id} not found`);
            }

            return tx.size.delete({
              where: {
                id: size.id,
              },
            });
          }

          // Add size
          if (size.action === "add") {
            return tx.size.create({
              data: {
                name: size.name,
                images: size.images || [],
                quantity: Number(size.quantity),
                price: new Prisma.Decimal(size.price),
                productId: id,
              },
            });
          }
        }),
      );
    }

    // Recalculate lowest size base price and total quantity whenever sizes change
    if (sizes?.length) {
      const currentSizes = await tx.size.findMany({
        where: { productId: id },
        select: { price: true, quantity: true },
      });

      if (currentSizes.length > 0) {
        const nextBasePrice = Math.min(
          ...currentSizes.map((s) => Number(s.price)),
        );
        const nextQuantity = currentSizes.reduce(
          (sum, s) => sum + s.quantity,
          0,
        );

        await tx.product.update({
          where: { id },
          data: {
            price: new Prisma.Decimal(nextBasePrice),
            quantity: nextQuantity,
          },
        });
      }
    }

    // Return updated product
    return tx.product.findUnique({
      where: {
        id,
      },
      include: {
        category: true,
        sizes: true,
      },
    });
  });

  return data;
};

const deleteProductSizeById = async (id: string) => {
  const isSizeExist = await prisma.size.findUnique({
    where: {
      id,
    },
  });

  if (!isSizeExist) {
    throw new AppError(404, "size now Found");
  }

  const data = await prisma.$transaction(async (tx) => {
    const deleted = await tx.size.delete({
      where: {
        id,
      },
    });

    const remainingSizes = await tx.size.findMany({
      where: { productId: deleted.productId },
      select: { price: true, quantity: true },
    });

    if (remainingSizes.length > 0) {
      const nextBasePrice = Math.min(
        ...remainingSizes.map((s) => Number(s.price)),
      );
      const nextQuantity = remainingSizes.reduce(
        (sum, s) => sum + s.quantity,
        0,
      );

      await tx.product.update({
        where: { id: deleted.productId },
        data: {
          price: new Prisma.Decimal(nextBasePrice),
          quantity: nextQuantity,
        },
      });
    }

    return deleted;
  });

  return data;
};

export const productService = {
  createProduct,
  getAllProduct,
  getProductById,
  deleteProductById,
  updateProductById,
  deleteProductSizeById,
};
