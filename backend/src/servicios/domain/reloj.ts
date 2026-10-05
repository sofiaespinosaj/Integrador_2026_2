// Puerto del reloj: las reglas de plazo y horario dependen de «ahora», y así las pruebas lo fijan.
export abstract class Reloj {
  abstract ahora(): Date;
}
