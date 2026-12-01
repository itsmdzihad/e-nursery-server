import bcrypt from "bcryptjs";
import { prisma } from "./db.config.js";
import config from "./index.js";
import { Role } from "../../generated/prisma/enums.js";

const seedAdmin = async () => {
  const email = "test@gmail.com";

  const existingUser = await prisma.user.findUnique({
    where: {
      email,
    },
  });

  if (existingUser) {
    console.log("Demo admin already exists. Skipping seed.");
    console.log(`Email: ${email}`);
    console.log(`Password: admin@123`);
    return;
  }
  const passwordHash = await bcrypt.hash(
    "admin@123",
    Number(config.bcryptSaltRounds),
  );

  await prisma.user.create({
    data: {
      email,
      password: passwordHash,
      role: Role.ADMIN,
    },
  });

  console.log("Demo admin seeded successfully!");
  console.log(`Email: ${email}`);
  console.log(`Password: admin@123`);
};

export default seedAdmin;
