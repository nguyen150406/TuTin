// Shared helpers for tool definitions.
export class ToolError extends Error { constructor(code, message) { super(message); this.code = code; } }
export const S = (properties, required = []) => ({ type: 'object', properties, ...(required.length ? { required } : {}) });
export const str = (description, extra = {}) => ({ type: 'string', description, ...extra });
export const int = (description, extra = {}) => ({ type: 'integer', description, ...extra });
export const needLogin = (ctx) => { if (!ctx.userId) throw new ToolError('LOGIN_REQUIRED', 'Người dùng cần đăng nhập để dùng chức năng này.'); };
export const addCard = (ctx, card) => { ctx.cards.push(card); };
