/**
 * Vitest setup file — runs BEFORE any test file is loaded.
 *
 * Use this to stub env vars that modules read at import time
 * (e.g. @outreach/core/src/config/env.ts).
 *
 * Without this, vi.stubEnv() in beforeAll() runs too late — the env
 * module has already cached its values during the import phase.
 */

process.env.EVOLUTION_API_KEY = process.env.EVOLUTION_API_KEY || 'test-evolution-key';
process.env.EVOLUTION_API_URL = process.env.EVOLUTION_API_URL || 'http://localhost:8080';
process.env.EVOLUTION_INSTANCE_NAME = process.env.EVOLUTION_INSTANCE_NAME || 'test-instance';
process.env.UPLOAD_DIR = process.env.UPLOAD_DIR || '/tmp/uploads';
