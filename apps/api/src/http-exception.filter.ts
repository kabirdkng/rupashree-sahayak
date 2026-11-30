import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import { LoginThrottledException } from './auth/login-throttle.service';

type JsonResponse = {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => { json: (body: unknown) => void };
};

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<JsonResponse>();
    if (exception instanceof LoginThrottledException) {
      response.setHeader('Retry-After', String(exception.retryAfterSeconds));
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const record =
        typeof body === 'object' && body
          ? (body as { message?: unknown; messageBn?: unknown })
          : {};
      const raw = record.message ?? exception.message;
      const message = Array.isArray(raw) ? raw.join(', ') : String(raw);
      response.status(status).json({
        message,
        messageBn: record.messageBn ? String(record.messageBn) : banglaFor(status),
      });
      return;
    }
    console.error(exception);
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      message: 'Internal error',
      messageBn: 'কিছু একটা গন্ডগোল হয়েছে। একটু পরে আবার চেষ্টা করুন।',
    });
  }
}

function banglaFor(status: number): string {
  if (status === 401) return 'আবার ঢুকতে হবে।';
  if (status === 403) return 'এই কাজ আপনার দায়িত্বে নেই।';
  if (status === 404) return 'আবেদনটা খুঁজে পাওয়া যায়নি।';
  if (status === 409) return 'এই আবেদনটা এর মধ্যে বদলে গেছে। পাতাটা আবার খুলুন।';
  return 'তথ্যটা ঠিকমতো ভরা হয়নি।';
}
