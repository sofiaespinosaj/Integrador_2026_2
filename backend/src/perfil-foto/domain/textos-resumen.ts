// HU44 · RF-08, RF-09 — ÚNICO archivo del proyecto donde viven los textos del resumen de verificación del conductor. Los usan la implementación
// real (resumen-regulatorio.real.ts, solo cuando Policía, SIMIT y RUNT están `aprobado`: entonces «0» antecedentes y «0 multas» son ciertos) y la
// simulada (resumen-regulatorio.SIMULADO.ts, para demostraciones y pruebas). Una prueba de contrato exige que no aparezcan en ningún otro archivo.
export const TEXTOS_RESUMEN = Object.freeze({
  antecedentes: { etiqueta: 'Antecedentes judiciales', valor: '0' },
  runt: { etiqueta: 'RUNT', valor: 'Licencia vigente' },
  simit: { etiqueta: 'SIMIT', valor: '0 multas' },
  pie: 'Verificado al aprobar su cuenta',
});
