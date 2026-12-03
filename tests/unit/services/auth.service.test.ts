import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import config from "../../../src/config";
import * as authService from "../../../src/modules/auth/services/auth.service";
import { EmailAlreadyExistsError } from "../../../src/shared/errors/email-already-exists.error";
import { UnauthorizedError } from "../../../src/shared/errors/unauthorized.error";
import { InvalidDataError } from "../../../src/shared/errors/invalid-data.error";
import { makeUser, makePublicUser, USER_ID } from "../factories/user.factory";

jest.mock("../../../src/config", () => ({
  __esModule: true,
  default: {
    port: 3001,
    nodeEnv: "test",
    jwtSecret: "hypermarket_test_secret_2026",
    jwtExpiresIn: "1h",
    corsOrigin: [],
    mongodbUri: "",
  },
}));
jest.mock("../../../src/modules/users/repositories/user.repository", () =>
  require("../mocks/repositories").mockUserRepository
);
jest.mock("../../../src/modules/users/services/user.service", () =>
  require("../mocks/repositories").mockUserService
);
jest.mock("bcryptjs", () => ({ __esModule: true, default: { compare: jest.fn() } }));
jest.mock("jsonwebtoken", () => ({ __esModule: true, default: { sign: jest.fn() } }));

import { mockUserRepository, mockUserService } from "../mocks/repositories";

const mockCompare = bcrypt.compare as jest.Mock;
const mockSign = jwt.sign as jest.Mock;

describe("auth.service", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    config.jwtSecret = "hypermarket_test_secret_2026";
  });

  describe("register", () => {
    it("normaliza el email y delega en userService.create", async () => {
      mockUserRepository.findByEmail.mockResolvedValue(null);
      const publicUser = makePublicUser();
      mockUserService.create.mockResolvedValue(publicUser);

      const result = await authService.register({
        name: "Oliver Diaz",
        email: "  Oliver@Example.COM  ",
        password: "secret123",
      });

      expect(mockUserRepository.findByEmail).toHaveBeenCalledWith("oliver@example.com");
      expect(mockUserService.create).toHaveBeenCalledWith({
        name: "Oliver Diaz",
        email: "oliver@example.com",
        password: "secret123",
      });
      expect(result).toEqual(publicUser);
    });

    it("lanza EmailAlreadyExistsError si el email ya está registrado", async () => {
      mockUserRepository.findByEmail.mockResolvedValue(makeUser());

      await expect(
        authService.register({ name: "Oliver Diaz", email: "oliver@example.com", password: "secret123" })
      ).rejects.toThrow(EmailAlreadyExistsError);
      expect(mockUserService.create).not.toHaveBeenCalled();
    });

    it("lanza InvalidDataError si la contraseña tiene menos de 6 caracteres", async () => {
      mockUserRepository.findByEmail.mockResolvedValue(null);

      await expect(
        authService.register({ name: "Oliver Diaz", email: "oliver@example.com", password: "12345" })
      ).rejects.toThrow(InvalidDataError);
      await expect(
        authService.register({ name: "Oliver Diaz", email: "oliver@example.com", password: "12345" })
      ).rejects.toThrow("Password must be at least 6 characters");
      expect(mockUserService.create).not.toHaveBeenCalled();
    });

    it("lanza InvalidDataError si la contraseña está vacía", async () => {
      mockUserRepository.findByEmail.mockResolvedValue(null);

      await expect(
        authService.register({ name: "Oliver Diaz", email: "oliver@example.com", password: "" })
      ).rejects.toThrow(InvalidDataError);
    });
  });

  describe("login", () => {
    it("lanza InvalidDataError si falta el email", async () => {
      await expect(authService.login("", "secret123")).rejects.toThrow(InvalidDataError);
      await expect(authService.login("", "secret123")).rejects.toThrow("Email and password are required");
      expect(mockUserRepository.findByEmail).not.toHaveBeenCalled();
    });

    it("lanza InvalidDataError si falta la contraseña", async () => {
      await expect(authService.login("oliver@example.com", "")).rejects.toThrow(InvalidDataError);
      expect(mockUserRepository.findByEmail).not.toHaveBeenCalled();
    });

    it("lanza UnauthorizedError si el usuario no existe", async () => {
      mockUserRepository.findByEmail.mockResolvedValue(null);

      await expect(authService.login("oliver@example.com", "secret123")).rejects.toThrow(UnauthorizedError);
      await expect(authService.login("oliver@example.com", "secret123")).rejects.toThrow("Invalid credentials");
    });

    it("lanza UnauthorizedError si la contraseña no coincide", async () => {
      mockUserRepository.findByEmail.mockResolvedValue(makeUser());
      mockCompare.mockResolvedValue(false);

      await expect(authService.login("oliver@example.com", "wrong-pass")).rejects.toThrow(UnauthorizedError);
      await expect(authService.login("oliver@example.com", "wrong-pass")).rejects.toThrow("Invalid credentials");
    });

    it("retorna token y usuario sin password con credenciales válidas", async () => {
      const user = makeUser();
      mockUserRepository.findByEmail.mockResolvedValue(user);
      mockCompare.mockResolvedValue(true);
      mockSign.mockReturnValue("token-abc");

      const result = await authService.login("Oliver@Example.COM ", "secret123");

      expect(mockUserRepository.findByEmail).toHaveBeenCalledWith("oliver@example.com");
      expect(mockSign).toHaveBeenCalledWith(
        { id: user.id, email: user.email, role: user.role },
        config.jwtSecret,
        { expiresIn: config.jwtExpiresIn }
      );
      expect(result).toEqual({ token: "token-abc", user: expect.not.objectContaining({ password: expect.any(String) }) });
    });

    it("rechaza un usuario bloqueado sin comparar la contraseña ni generar JWT", async () => {
      const user = makeUser({ status: "blocked" });
      mockUserRepository.findByEmail.mockResolvedValue(user);
      mockCompare.mockResolvedValue(true);

      await expect(authService.login(user.email, "secret123")).rejects.toThrow("Invalid credentials");

      expect(mockCompare).not.toHaveBeenCalled();
      expect(mockSign).not.toHaveBeenCalled();
    });

    it("mantiene el login permitido para un usuario pending", async () => {
      const user = makeUser({ status: "pending" });
      mockUserRepository.findByEmail.mockResolvedValue(user);
      mockCompare.mockResolvedValue(true);
      mockSign.mockReturnValue("token-pending");

      await expect(authService.login(user.email, "secret123")).resolves.toMatchObject({ token: "token-pending" });
      expect(mockSign).toHaveBeenCalled();
    });

    it("lanza Error si JWT_SECRET no está configurado", async () => {
      config.jwtSecret = "";
      mockUserRepository.findByEmail.mockResolvedValue(makeUser());
      mockCompare.mockResolvedValue(true);

      await expect(authService.login("oliver@example.com", "secret123")).rejects.toThrow("JWT_SECRET is not configured");
    });
  });

  describe("getMe", () => {
    it("retorna el usuario público sin password", async () => {
      mockUserRepository.findById.mockResolvedValue(makeUser());

      const result = await authService.getMe(USER_ID);

      expect(mockUserRepository.findById).toHaveBeenCalledWith(USER_ID);
      expect(result).toEqual(makePublicUser());
      expect(result).not.toHaveProperty("password");
    });

    it("lanza UnauthorizedError si el usuario no existe", async () => {
      mockUserRepository.findById.mockResolvedValue(null);

      await expect(authService.getMe(USER_ID)).rejects.toThrow(UnauthorizedError);
      await expect(authService.getMe(USER_ID)).rejects.toThrow("User not found");
    });
  });

  describe("updateMe", () => {
    it("actualiza name y phone (trim) y devuelve el usuario público", async () => {
      const updated = makeUser({ name: "Nuevo Nombre", phone: "809-123-4567" });
      mockUserRepository.updateById.mockResolvedValue(updated);

      const result = await authService.updateMe(USER_ID, { name: "  Nuevo Nombre  ", phone: "  809-123-4567  " });

      expect(mockUserRepository.updateById).toHaveBeenCalledWith(USER_ID, {
        name: "Nuevo Nombre",
        phone: "809-123-4567",
      });
      expect(result).toEqual(makePublicUser({ name: "Nuevo Nombre", phone: "809-123-4567" }));
      expect(result).not.toHaveProperty("password");
    });

    it("actualiza solo name", async () => {
      mockUserRepository.updateById.mockResolvedValue(makeUser({ name: "Nuevo" }));

      await authService.updateMe(USER_ID, { name: "Nuevo" });

      expect(mockUserRepository.updateById).toHaveBeenCalledWith(USER_ID, { name: "Nuevo" });
    });

    it("actualiza solo phone y permite '' para limpiarlo", async () => {
      mockUserRepository.updateById.mockResolvedValue(makeUser({ phone: "" }));

      await authService.updateMe(USER_ID, { phone: "  " });

      expect(mockUserRepository.updateById).toHaveBeenCalledWith(USER_ID, { phone: "" });
    });

    it.each(["email", "role", "password", "status", "address", "avatar"])(
      "rechaza el campo prohibido %s",
      async (forbidden) => {
        await expect(authService.updateMe(USER_ID, { [forbidden]: "x" })).rejects.toThrow(InvalidDataError);
        await expect(authService.updateMe(USER_ID, { [forbidden]: "x" })).rejects.toThrow(
          "Only name and phone can be updated"
        );
        expect(mockUserRepository.updateById).not.toHaveBeenCalled();
      }
    );

    it("rechaza campos desconocidos", async () => {
      await expect(authService.updateMe(USER_ID, { foo: "bar" })).rejects.toThrow(InvalidDataError);
      expect(mockUserRepository.updateById).not.toHaveBeenCalled();
    });

    it("rechaza name vacío", async () => {
      await expect(authService.updateMe(USER_ID, { name: "" })).rejects.toThrow(
        "Name must be a non-empty string"
      );
      expect(mockUserRepository.updateById).not.toHaveBeenCalled();
    });

    it("rechaza name con whitespace", async () => {
      await expect(authService.updateMe(USER_ID, { name: "   " })).rejects.toThrow(
        "Name must be a non-empty string"
      );
      expect(mockUserRepository.updateById).not.toHaveBeenCalled();
    });

    it("rechaza tipos incorrectos", async () => {
      await expect(authService.updateMe(USER_ID, { name: 123 })).rejects.toThrow(InvalidDataError);
      await expect(authService.updateMe(USER_ID, { phone: { number: "x" } })).rejects.toThrow(InvalidDataError);
      expect(mockUserRepository.updateById).not.toHaveBeenCalled();
    });

    it("rechaza un body sin campos", async () => {
      await expect(authService.updateMe(USER_ID, {})).rejects.toThrow("Nothing to update");
      expect(mockUserRepository.updateById).not.toHaveBeenCalled();
    });

    it("lanza UnauthorizedError si el usuario no existe", async () => {
      mockUserRepository.updateById.mockResolvedValue(null);

      await expect(authService.updateMe(USER_ID, { name: "Nuevo" })).rejects.toThrow(UnauthorizedError);
      await expect(authService.updateMe(USER_ID, { name: "Nuevo" })).rejects.toThrow("User not found");
    });
  });
});
