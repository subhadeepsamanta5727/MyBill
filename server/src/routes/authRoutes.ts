import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { createUserSchema, loginSchema } from '../shared/index.js';
import { requireAuth, requireRole, signToken } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { User } from '../models/User.js';

export const authRouter = Router();

authRouter.post('/login', async (req, res, next) => {
  try {
    const { email, password } = loginSchema.parse(req.body);
    const user = await User.findOne({ email: email.toLowerCase(), isActive: true });
    if (!user) {
      throw new AppError(401, 'Invalid email or password');
    }
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      throw new AppError(401, 'Invalid email or password');
    }

    const authUser = {
      id: user._id.toString(),
      email: user.email,
      name: user.name,
      role: user.role,
    };
    const token = signToken(authUser);
    res.json({ token, user: authUser });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

authRouter.get('/users', requireAuth, requireRole('ADMIN'), async (_req, res, next) => {
  try {
    const users = await User.find({}, { passwordHash: 0 }).sort({ createdAt: -1 }).lean();
    res.json(users);
  } catch (err) {
    next(err);
  }
});

authRouter.post('/users', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const dto = createUserSchema.parse(req.body);
    const passwordHash = await bcrypt.hash(dto.password, 10);
    const user = await User.create({
      name: dto.name,
      email: dto.email.toLowerCase(),
      passwordHash,
      role: dto.role,
    });
    res.status(201).json({
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
    });
  } catch (err) {
    next(err);
  }
});
