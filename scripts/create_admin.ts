import dotenv from "dotenv";
import mongoose from "mongoose";
import { UserModel } from "../src/modules/users/models/user.model";

dotenv.config();

const MIN_PASSWORD_LENGTH = 12;

const fail = (message: string): never => {
  throw new Error(`[admin:create] ${message}`);
};

const run = async (): Promise<void> => {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const name = process.env.ADMIN_NAME?.trim() || "Administrador";
  const password = process.env.ADMIN_PASSWORD ?? "";

  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    fail("ADMIN_EMAIL es obligatorio y debe ser un email válido");
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    fail(`ADMIN_PASSWORD es obligatoria y debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres`);
  }

  const uri = process.env.MONGODB_URI;
  if (!uri) fail("MONGODB_URI no está configurada");

  console.log("[admin:create] Conectando a MongoDB...");
  await mongoose.connect(uri!);

  try {
    const existing = await UserModel.findOne({ email });
    if (existing) {
      fail(`Ya existe un usuario con email ${email} (id=${existing._id}, role=${existing.role}). No se sobrescribe.`);
    }

    const admin = await UserModel.create({
      name,
      email,
      password,
      role: "admin",
    });

    console.log("[admin:create] Administrador creado", {
      id: admin._id,
      name: admin.name,
      email: admin.email,
      role: admin.role,
    });
  } finally {
    await mongoose.disconnect();
  }
};

run().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
