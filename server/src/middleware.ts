import { NextFunction, Request, Response } from 'express';
import { verifyAccess } from './auth';
export function requireAuth(req: Request, res: Response, next: NextFunction) { try { const h = req.headers.authorization; if (!h?.startsWith('Bearer ')) throw new Error(); req.user = verifyAccess(h.slice(7)); next(); } catch { res.status(401).json({ error: 'Invalid or missing access token' }); } }
export function requireAdmin(req: Request, res: Response, next: NextFunction) { if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Admin role required' }); next(); }
export function asyncRoute(fn: (req: Request,res: Response,next: NextFunction)=>Promise<unknown>) { return (req: Request,res: Response,next: NextFunction) => fn(req,res,next).catch(next); }
