import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common';

export function badRequest(messageBn: string, message = messageBn): never {
  throw new BadRequestException({ message, messageBn });
}

export function notFound(messageBn = 'আবেদনটা খুঁজে পাওয়া যায়নি।'): never {
  throw new NotFoundException({ message: 'Not found', messageBn });
}

export function forbidden(messageBn = 'এই কাজ আপনার দায়িত্বে নেই।'): never {
  throw new ForbiddenException({ message: 'Forbidden', messageBn });
}

export function conflict(messageBn: string): never {
  throw new ConflictException({ message: 'Conflict', messageBn });
}

export function tooManyRequests(messageBn: string): never {
  throw new HttpException(
    { message: 'Too many requests', messageBn },
    HttpStatus.TOO_MANY_REQUESTS,
  );
}
