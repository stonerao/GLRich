import { PipeTransform, Injectable, BadRequestException, ValidationError } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

/**
 * 全局验证管道
 * 用于验证请求数据
 */
@Injectable()
export class ValidationPipe implements PipeTransform {
  async transform(value: any, metadata: any) {
    if (!metadata.type || metadata.type === String || metadata.type === Number) {
      return value;
    }

    const object = plainToInstance(metadata.type, value);
    const errors = await validate(object);

    if (errors.length > 0) {
      const messages = errors.map((error: ValidationError) => {
        const constraints = error.constraints || {};
        return Object.values(constraints).join(', ');
      });
      throw new BadRequestException({
        message: '数据验证失败',
        errors: messages,
      });
    }

    return value;
  }
}

