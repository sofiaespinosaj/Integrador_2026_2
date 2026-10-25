import { describe, expect, it } from 'vitest';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { CrearPqrsDto } from './crear-pqrs.dto.js';

describe('CrearPqrsDto', () => {
  it('valida exitosamente un DTO correcto sin servicio_id', async () => {
    const objeto = plainToInstance(CrearPqrsDto, {
      tipo: 'peticion',
      asunto: 'Consulta de horario',
      descripcion: 'Quisiera saber qué horarios manejan para lavado.',
    });

    const errores = await validate(objeto);
    expect(errores.length).toBe(0);
  });

  it('valida exitosamente un DTO con servicio_id UUID v4 válido', async () => {
    const objeto = plainToInstance(CrearPqrsDto, {
      tipo: 'queja',
      asunto: 'Retraso en entrega',
      descripcion: 'El vehículo fue entregado media hora tarde.',
      servicio_id: 'a1b2c3d4-e5f6-4a1b-8c2d-3e4f5a6b7c8d',
    });

    const errores = await validate(objeto);
    expect(errores.length).toBe(0);
  });

  it('falla cuando el tipo de PQRS es inválido', async () => {
    const objeto = plainToInstance(CrearPqrsDto, {
      tipo: 'invalido',
      asunto: 'Asunto de prueba',
      descripcion: 'Descripción con longitud suficiente para pasar.',
    });

    const errores = await validate(objeto);
    expect(errores.length).toBeGreaterThan(0);
    const errorTipo = errores.find((e) => e.property === 'tipo');
    expect(errorTipo).toBeDefined();
  });

  it('falla cuando el asunto es muy corto (< 3 caracteres)', async () => {
    const objeto = plainToInstance(CrearPqrsDto, {
      tipo: 'reclamo',
      asunto: 'ab',
      descripcion: 'Descripción con longitud suficiente para pasar.',
    });

    const errores = await validate(objeto);
    expect(errores.length).toBeGreaterThan(0);
    const errorAsunto = errores.find((e) => e.property === 'asunto');
    expect(errorAsunto).toBeDefined();
  });

  it('falla cuando la descripción es muy corta (< 10 caracteres)', async () => {
    const objeto = plainToInstance(CrearPqrsDto, {
      tipo: 'sugerencia',
      asunto: 'Sugerencia de lavado',
      descripcion: 'Muy corto',
    });

    const errores = await validate(objeto);
    expect(errores.length).toBeGreaterThan(0);
    const errorDesc = errores.find((e) => e.property === 'descripcion');
    expect(errorDesc).toBeDefined();
  });

  it('falla cuando servicio_id no es un UUID válido', async () => {
    const objeto = plainToInstance(CrearPqrsDto, {
      tipo: 'reclamo',
      asunto: 'Cobro indebido',
      descripcion: 'Se realizó un cobro no justificado en el servicio.',
      servicio_id: 'no-es-un-uuid',
    });

    const errores = await validate(objeto);
    expect(errores.length).toBeGreaterThan(0);
    const errorServicio = errores.find((e) => e.property === 'servicio_id');
    expect(errorServicio).toBeDefined();
  });
});
