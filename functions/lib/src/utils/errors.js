"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppError = void 0;
exports.handleHttpError = handleHttpError;
class AppError extends Error {
    statusCode;
    code;
    constructor(statusCode, code, message) {
        super(message);
        this.statusCode = statusCode;
        this.code = code;
        this.name = 'AppError';
    }
}
exports.AppError = AppError;
function handleHttpError(res, err) {
    if (err instanceof AppError) {
        res.status(err.statusCode).json({ error: err.code, message: err.message });
        return;
    }
    console.error('[BackendError]', err);
    res.status(500).json({ error: 'INTERNAL_ERROR', message: 'An unexpected server error occurred.' });
}
//# sourceMappingURL=errors.js.map