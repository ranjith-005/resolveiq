import { matchedData } from "express-validator";
import { addComment, listComments } from "../services/comment.service.js";
import { sendSuccess } from "../utils/response.js";

const ticketId = (req) => matchedData(req, { locations: ["params"] }).id;

export async function create(req, res) {
  const comment = await addComment(req.user, ticketId(req), matchedData(req, { locations: ["body"] }));
  sendSuccess(res, 201, comment, "Comment added");
}

export async function list(req, res) {
  sendSuccess(res, 200, await listComments(req.user, ticketId(req)));
}
