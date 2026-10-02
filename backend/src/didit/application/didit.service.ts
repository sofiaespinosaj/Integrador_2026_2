import { BadGatewayException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import type { DiditCreateSessionResponse, VerifyStatusResponse } from '../domain/didit.types.js';
import { EDAD_MINIMA, edadEn, parsearFechaNacimiento } from '../domain/edad.js';
import { DiditApiClient } from '../infrastructure/didit-api.client.js';

const SIN_SESION = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

const MSG_MENOR_DE_EDAD = `Solo pueden usar el servicio personas mayores de ${EDAD_MINIMA} años.`;

@Injectable()
export class DiditService {
  private readonly logger = new Logger(DiditService.name);
  private readonly admin: SupabaseClient;

  constructor(
    private readonly apiClient: DiditApiClient,
    config: ConfigService,
  ) {
    const url = config.getOrThrow<string>('SUPABASE_URL');
    const serviceKey = config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY');
    this.admin = createClient(url, serviceKey, { auth: SIN_SESION });
  }

  /**
   * Crea una sesión de Didit para iniciar el flujo de verificación.
   */
  async createSession(userId: string): Promise<DiditCreateSessionResponse> {
    return this.apiClient.createSession(userId);
  }

  async verifyStatusAndSync(user: AuthUser, sessionId: string): Promise<VerifyStatusResponse> {
    this.logger.log(`Verificando estado de la sesión Didit ${sessionId} para el usuario ${user.id}`);

    // 1. Consultar resultado en Didit API
    const decisionData = await this.apiClient.getSessionDecision(sessionId);

    // SEGURIDAD (H-7): Verificar que la sesión pertenece al usuario autenticado.
    // vendor_data contiene el user.id que se envió al crear la sesión.
    // Sin esta validación, un atacante podría enviar el session_id de otra persona
    // y obtener los datos de identidad de esa persona en su propia cuenta.
    const vendorData = (decisionData as any).vendor_data;
    if (vendorData && vendorData !== user.id) {
      this.logger.error(
        `[SEGURIDAD] El usuario ${user.id} intentó consultar la sesión ${sessionId} que pertenece a ${vendorData}`,
      );
      throw new ForbiddenException(
        'Esta sesión de verificación no pertenece a tu cuenta. No puedes consultar sesiones de otros usuarios.',
      );
    }

    const rawDecision = (decisionData.decision || decisionData.status || '').toLowerCase().trim();
    // Solo el estado: la respuesta trae datos personales (H-6, RF-23).
    this.logger.log(`Decisión de Didit para la sesión ${sessionId}: ${rawDecision || 'sin decisión'}`);

    let resultado: 'aprobado' | 'rechazado' | 'revision_manual' | 'no_iniciado' | 'en_proceso';
    let mensaje: string;

    if (rawDecision === 'approved') {
      resultado = 'aprobado';
      mensaje = 'Verificación biométrica completada con éxito.';
    } else if (rawDecision === 'not started' || rawDecision === 'not_started' || rawDecision === 'created') {
      resultado = 'no_iniciado';
      mensaje = 'No has completado el proceso de verificación en Didit. Abre la página de Didit y realiza el escaneo de tu cédula y prueba de vida.';
    } else if (rawDecision === 'in progress' || rawDecision === 'in_progress' || rawDecision === 'pending') {
      resultado = 'en_proceso';
      mensaje = 'La verificación aún está en proceso en Didit. Por favor completa los pasos en la página de Didit.';
    } else if (rawDecision === 'declined' || rawDecision === 'rejected' || rawDecision === 'failed' || rawDecision === 'expired') {
      resultado = 'rechazado';
      mensaje = 'La verificación fue rechazada por Didit. Por favor intenta de nuevo asegurándote de contar con buena iluminación y datos legibles.';
    } else if (rawDecision === 'in review' || rawDecision === 'needs review' || rawDecision === 'in_review') {
      resultado = 'revision_manual';
      mensaje = 'Tu verificación requiere revisión manual por parte del equipo de soporte.';
    } else {
      resultado = 'no_iniciado';
      mensaje = 'No se ha completado la validación en Didit. Por favor ingresa a la página de Didit y realiza la verificación.';
    }

    const tipoUsuario = user.role === 'conductor' ? 'conductor' : 'cliente';

    // 2. Extraer los datos provenientes de Didit API v3 (id_verifications, liveness_checks, user_details, etc.)
    const d = decisionData as any;
    const idVerif = (Array.isArray(d.id_verifications) ? d.id_verifications[0] : (d.id_verification || {})) || {};
    const liveness = (Array.isArray(d.liveness_checks) ? d.liveness_checks[0] : (d.liveness_check || {})) || {};
    const extraFields = idVerif.extra_fields || {};

    const ext = {
      ...extraFields,
      ...idVerif,
      ...d.user_details,
      ...d.ocr,
      ...d.features?.ocr,
      ...d.extracted_data,
      ...d.person,
      ...d.user_data,
      ...d.data,
      ...d,
    };

    const fullName = (idVerif.full_name || ext.name || ext.full_name || ext.nombre_completo || ext.user_name || '').toString().trim();
    let nameFromFull = '';
    let surnameFromFull = '';
    if (fullName) {
      const parts = fullName.split(/\s+/).filter(Boolean);
      if (parts.length === 1) {
        nameFromFull = parts[0];
      } else if (parts.length === 2) {
        nameFromFull = parts[0];
        surnameFromFull = parts[1];
      } else if (parts.length === 3) {
        nameFromFull = `${parts[0]} ${parts[1]}`;
        surnameFromFull = parts[2];
      } else if (parts.length >= 4) {
        nameFromFull = `${parts[0]} ${parts[1]}`;
        surnameFromFull = parts.slice(2).join(' ');
      }
    }

    const nombresExt = (
      idVerif.first_name ||
      ext.first_name ||
      ext.given_names ||
      ext.names ||
      ext.nombre ||
      ext.nombres ||
      nameFromFull ||
      ''
    ).toString().trim();

    const apellidosExt = (
      idVerif.last_name ||
      ext.last_name ||
      ext.family_name ||
      ext.surnames ||
      ext.apellido ||
      ext.apellidos ||
      surnameFromFull ||
      ''
    ).toString().trim();

    const cedulaExt = (
      idVerif.personal_number ||
      ext.personal_number ||
      idVerif.document_number ||
      ext.document_number ||
      ext.id_number ||
      ext.document_id ||
      ext.cedula ||
      ext.numero_cedula ||
      ''
    ).toString().trim();

    const fechaNacimiento = (
      idVerif.date_of_birth ||
      ext.date_of_birth ||
      ext.birth_date ||
      ext.dob ||
      ext.fecha_nacimiento ||
      ''
    ).toString().trim();

    const fechaExpedicion = (
      idVerif.date_of_issue ||
      extraFields.first_issue_date ||
      ext.date_of_issue ||
      ext.issue_date ||
      ext.doi ||
      ext.fecha_expedicion ||
      ''
    ).toString().trim();

    const lugarExpedicion = (
      idVerif.place_of_birth ||
      idVerif.issuing_state_name ||
      ext.place_of_issue ||
      ext.issue_place ||
      ext.poi ||
      ext.lugar_expedicion ||
      ''
    ).toString().trim();

    const tipoSangre = (
      extraFields.blood_group ||
      ext.blood_group ||
      ext.blood_type ||
      ext.rh ||
      ext.tipo_sangre ||
      ''
    ).toString().trim();

    const sexo = (
      idVerif.gender ||
      ext.gender ||
      ext.sex ||
      ext.sexo ||
      ''
    ).toString().trim();

    const docs = d.document_images || (Array.isArray(d.documents) ? d.documents[0] : {}) || {};
    const faces = d.face_images || {};

    const fotoCedulaUrl = (
      idVerif.front_image ||
      idVerif.portrait_image ||
      ext.document_front_image ||
      ext.front_image ||
      ext.foto_cedula_url ||
      docs.front ||
      docs.front_image ||
      ''
    ).toString().trim();

    const reconocimientoFacialUrl = (
      liveness.reference_image ||
      idVerif.portrait_image ||
      ext.selfie_image ||
      ext.face_image ||
      ext.reconocimiento_facial_url ||
      faces.selfie ||
      faces.face_image ||
      ''
    ).toString().trim();

    // Nunca una imagen de ejemplo en lugar de la de la persona (rastro de H-7, RF-24).
    const fotoPath = reconocimientoFacialUrl || fotoCedulaUrl;

    // Con la restricción de edad de Didit, la decisión llega rechazada con el aviso MIN_AGE_NOT_REACHED (D-5).
    if (JSON.stringify(d).includes('MIN_AGE_NOT_REACHED')) {
      resultado = 'rechazado';
      mensaje = MSG_MENOR_DE_EDAD;
    }

    // «Aprobado» solo cuenta con imágenes y datos obligatorios de Didit (RF-24, RF-27) y mayoría de edad (RF-35).
    if (resultado === 'aprobado') {
      if (!fotoPath) {
        throw new BadGatewayException('Didit no devolvió las imágenes de la verificación. Intenta de nuevo.');
      }
      const nacimiento = parsearFechaNacimiento(fechaNacimiento);
      if (!nombresExt || !apellidosExt || !cedulaExt || !nacimiento) {
        throw new BadGatewayException('Didit no devolvió todos tus datos de identidad. Intenta de nuevo.');
      }
      if (edadEn(nacimiento, new Date()) < EDAD_MINIMA) {
        resultado = 'rechazado';
        mensaje = MSG_MENOR_DE_EDAD;
      }
    }

    // 3. Calcular número de intento (1 a 3) y registrar en `verificaciones_rostro`
    let intento = 1;
    try {
      const { count } = await this.admin
        .from('verificaciones_rostro')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id);
      intento = Math.min((count || 0) + 1, 3);
    } catch {
      intento = 1;
    }

    const coincidenciaNum =
      typeof d.coincidencia === 'number'
        ? d.coincidencia
        : typeof d.score === 'number'
          ? d.score
          : resultado === 'aprobado'
            ? 100.0
            : 0.0;

    const pruebaVidaBool = resultado === 'aprobado';

    const payloadVerificacion = {
      user_id: user.id,
      intento,
      coincidencia: coincidenciaNum,
      prueba_vida: pruebaVidaBool,
      resultado,
      foto_path: fotoPath,
      didit_session_id: sessionId,
    };

    this.logger.log(`Registrando verificación de la sesión ${sessionId}: ${resultado} (intento ${intento})`);

    try {
      const { error: errVerif } = await this.admin.from('verificaciones_rostro').insert(payloadVerificacion);

      if (errVerif) {
        this.logger.warn(`Intento 1 en verificaciones_rostro falló: ${errVerif.message}. Reintentando fallback.`);
        const { error: errFallback } = await this.admin.from('verificaciones_rostro').insert({
          user_id: user.id,
          resultado,
          foto_path: fotoPath,
          didit_session_id: sessionId,
        });
        if (errFallback) {
          this.logger.error(`Fallback en verificaciones_rostro también falló: ${errFallback.message}`);
        }
      }
    } catch (e) {
      this.logger.error(`Excepción al insertar en verificaciones_rostro: ${e}`);
    }

    // Si el resultado no fue aprobado, retornamos de inmediato con el estado sin modificar cliente/conductor
    if (resultado !== 'aprobado') {
      return {
        session_id: sessionId,
        resultado,
        mensaje,
      };
    }

    // Asegurar que nombre, apellido y cédula se mapeen correctamente
    const nombres = nombresExt.toUpperCase();
    const apellidos = apellidosExt.toUpperCase();
    const cedula = cedulaExt;

    const now = new Date().toISOString();

    // 4. Inserción / Actualización en la tabla `clientes` o `conductores`
    if (tipoUsuario === 'conductor') {
      const payloadConductor = {
        user_id: user.id,
        nombre: nombres,
        apellido: apellidos,
        cedula,
        licencia_conduccion: cedula,
        estado_verificacion: 'verificado',
        estado_disponibilidad: 'disponible',
        fecha_nacimiento: fechaNacimiento || null,
        fecha_expedicion: fechaExpedicion || null,
        lugar_expedicion: lugarExpedicion || null,
        tipo_sangre: tipoSangre || null,
        sexo: sexo || null,
        foto_cedula_url: fotoCedulaUrl || fotoPath || null,
        reconocimiento_facial_url: reconocimientoFacialUrl || fotoPath || null,
        rostro_verificado: true,
        rostro_verificado_at: now,
      };

      let { error: errConductor } = await this.admin
        .from('conductores')
        .upsert(payloadConductor, { onConflict: 'user_id' });

      if (errConductor && errConductor.message?.includes('column')) {
        const { error: errFallback } = await this.admin.from('conductores').upsert(
          {
            user_id: user.id,
            nombre: nombres,
            apellido: apellidos,
            cedula,
            licencia_conduccion: cedula,
            estado_verificacion: 'verificado',
            estado_disponibilidad: 'disponible',
            foto_cedula_url: fotoCedulaUrl || fotoPath || null,
            reconocimiento_facial_url: reconocimientoFacialUrl || fotoPath || null,
            rostro_verificado: true,
            rostro_verificado_at: now,
          },
          { onConflict: 'user_id' },
        );
        errConductor = errFallback;
      }

      if (errConductor) {
        this.logger.error(`Error actualizando conductor: ${errConductor.message}`);
        throw new Error(`No se pudo guardar la información del conductor: ${errConductor.message}`);
      }
    } else {
      // Para 'cliente' (columnas exactas de la tabla clientes)
      const payloadCliente = {
        user_id: user.id,
        nombre: nombres,
        apellido: apellidos,
        cedula,
        correo: user.email,
        fecha_nacimiento: fechaNacimiento || null,
        fecha_expedicion: fechaExpedicion || null,
        lugar_expedicion: lugarExpedicion || null,
        tipo_sangre: tipoSangre || null,
        sexo: sexo || null,
        foto_cedula_url: fotoCedulaUrl || fotoPath || null,
        reconocimiento_facial_url: reconocimientoFacialUrl || fotoPath || null,
        rostro_verificado: true,
        rostro_verificado_at: now,
      };

      let { error: errCliente } = await this.admin
        .from('clientes')
        .upsert(payloadCliente, { onConflict: 'user_id' });

      if (errCliente && errCliente.message?.includes('column')) {
        this.logger.warn(`Intento 1 en clientes falló: ${errCliente.message}. Probando fallback con columnas básicas.`);
        const { error: errFallback } = await this.admin.from('clientes').upsert(
          {
            user_id: user.id,
            nombre: nombres,
            apellido: apellidos,
            cedula,
            correo: user.email,
            foto_cedula_url: fotoCedulaUrl || fotoPath || null,
            reconocimiento_facial_url: reconocimientoFacialUrl || fotoPath || null,
            rostro_verificado: true,
            rostro_verificado_at: now,
          },
          { onConflict: 'user_id' },
        );
        errCliente = errFallback;
      }

      if (errCliente) {
        this.logger.error(`Error actualizando cliente: ${errCliente.message}`);
        throw new Error(`No se pudo guardar la información del cliente: ${errCliente.message}`);
      }
    }

    // 5. Sincronizar metadatos en Supabase Auth.users (user_metadata)
    await this.admin.auth.admin.updateUserById(user.id, {
      user_metadata: {
        names: nombres,
        lastNames: apellidos,
        documentNumber: cedula,
        birthDate: fechaNacimiento || null,
        expeditionDate: fechaExpedicion || null,
        expeditionPlace: lugarExpedicion || null,
        bloodType: tipoSangre || null,
        gender: sexo || null,
        profile_completed: true,
        face_verified: true,
      },
    });

    return {
      session_id: sessionId,
      resultado: 'aprobado',
      mensaje: 'Verificación biométrica y actualización de perfil completada con éxito.',
      datos_actualizados: {
        nombre: nombres,
        apellido: apellidos,
        cedula,
        rostro_verificado: true,
        rostro_verificado_at: now,
      },
    };
  }

}
