import { NextFunction, Request, Response } from "express";
import catchAsync from "../../utils/catchAsync.js";
import { productService } from "./product.service.js";
import sendRes from "../../utils/sendRes.js";

const createProduct = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const result = await productService.createProduct(req.body);

    sendRes({
      res,
      success: true,
      message: "Product created successfully",
      statusCode: 200,
      data: result,
    });
  },
);

const getAllProduct = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const result = await productService.getAllProduct({
      page: req.query.page as string | undefined,
      limit: req.query.limit as string | undefined,
      search: req.query.search as string | undefined,
      categoryId: req.query.categoryId as string | undefined,
    });
    sendRes({
      res,
      success: true,
      message: "Fetch All Product",
      statusCode: 200,
      data: result,
    });
  },
);

const getProductById = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const id = req.params.id as string;
    const result = await productService.getProductById(id);

    sendRes({
      res,
      success: true,
      message: "Fetch Product Successfully",
      statusCode: 200,
      data: result,
    });
  },
);

const deleteProductById = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const result = await productService.deleteProductById(
      req.params.id as string,
    );

    sendRes({
      res,
      success: true,
      message: "Product Delete Successfully",
      statusCode: 200,
      data: result,
    });
  },
);

const updateProductById = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const result = await productService.updateProductById(
      req.params.id as string,
      req.body,
    );
    sendRes({
      res,
      success: true,
      message: "Product Update Successfully",
      statusCode: 200,
      data: result,
    });
  },
);

const deleteProductSizeById = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const result = await productService.deleteProductSizeById(
      req.params.id as string,
    );

    sendRes({
      res,
      success: true,
      message: "Product Size Deleted Successfully",
      statusCode: 200,
      data: result,
    });
  },
);

export const productController = {
  createProduct,
  getAllProduct,
  getProductById,
  deleteProductById,
  updateProductById,
  deleteProductSizeById,
};
