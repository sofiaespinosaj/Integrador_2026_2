import { Controller, Get } from '@nestjs/common';
import { Roles } from './decorators/roles.decorator.js';

@Controller('admin')
export class AdminController {
  // Ruta de prueba del RBAC: solo admin (RF-22).
  @Get('ping')
  @Roles('admin')
  ping() {
    return { ok: true };
  }
}
