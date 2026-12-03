import path from "path";
import dotenv from "dotenv";
import { makeUser } from "../unit/factories/user.factory";
import { mockUserRepository } from "../unit/mocks/repositories";

dotenv.config({ path: path.resolve(__dirname, "../../.env.test"), override: true });
process.env.NODE_ENV = "test";

// Las pruebas unitarias no deben consultar MongoDB. El middleware de autenticación
// resuelve el usuario con este repositorio; se simula por defecto con un usuario válido.
jest.mock("../../src/modules/users/repositories/user.repository", () => mockUserRepository);

beforeEach(() => {
  mockUserRepository.findById.mockResolvedValue(makeUser());
});
