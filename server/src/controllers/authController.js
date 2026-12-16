import { matchedData } from "express-validator";
import { registerUser, loginUser, updateOwnProfile } from "../services/authService.js";
import { sendSuccess } from "../utils/response.js";

// Express 5 forwards rejected promises from async handlers to the error handler.

export async function register(req, res) {
  const { name, email, password } = req.body; // role / isActive are deliberately ignored
  const { token, user } = await registerUser({ name, email, password });
  sendSuccess(res, 201, { token, user }, "Registration successful");
}

export async function login(req, res) {
  const { email, password } = req.body;
  const { token, user } = await loginUser({ email, password });
  sendSuccess(res, 200, { token, user }, "Login successful");
}

// req.user is loaded fresh from the database by the authenticate middleware.
export function me(req, res) {
  sendSuccess(res, 200, { user: req.user });
}

// JWTs are stateless: the server keeps no session or token list, so there is nothing to destroy
// here. Logging out means the frontend deletes its stored token. A copied token stays valid until
// it expires (1 day); deactivating the user blocks it immediately, because authenticate re-reads
// the user on every request. A server-side denylist can be added later if revocation is needed.
export function logout(req, res) {
  sendSuccess(res, 200, null, "Logged out");
}

// Every key the client sent goes to the service so it can refuse role/email/isActive changes.
export async function updateMe(req, res) {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const user = await updateOwnProfile(req.user._id, Object.keys(body), matchedData(req, { locations: ["body"] }));
  sendSuccess(res, 200, { user }, "Profile updated");
}
