import { Injectable } from '@nestjs/common';
import { Reloj } from '../domain/reloj.js';

@Injectable()
export class RelojSistema extends Reloj {
  ahora(): Date {
    return new Date();
  }
}
