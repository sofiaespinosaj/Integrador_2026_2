import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

// La ruta no exige token (D-8: todo lo demás está protegido por defecto).
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
