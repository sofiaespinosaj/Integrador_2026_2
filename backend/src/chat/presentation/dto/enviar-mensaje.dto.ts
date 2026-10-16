import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class EnviarMensajeDto {
  @IsString({ message: 'El contenido debe ser una cadena de texto' })
  @IsNotEmpty({ message: 'El mensaje no puede estar vacío' })
  @MaxLength(1000, { message: 'El mensaje no puede exceder 1000 caracteres' })
  contenido!: string;
}
