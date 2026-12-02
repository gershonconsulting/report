// GET /api/auth/me → the signed-in user.
import { json } from '../../_lib/auth.js';
export const onRequestGet = ({ data }) => json({ user: data.user });
