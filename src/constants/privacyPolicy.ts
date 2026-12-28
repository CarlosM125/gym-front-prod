export const PRIVACY_POLICY_VERSION = '2026-04-v1';
export const PRIVACY_POLICY_UPDATED = 'Abril 2026';

export interface PrivacyPolicySection {
    title: string;
    paragraphs: string[];
    bullets?: string[];
}

export const PRIVACY_POLICY_SECTIONS: PrivacyPolicySection[] = [
    {
        title: '1. Responsable del Tratamiento de Datos',
        paragraphs: [
            'Gym Friends Fitness, con domicilio en Av. América 170103, Quito, Ecuador, es el responsable del tratamiento de los datos personales recopilados a través de su sistema de gestión de membresías (ERP), pantalla de acceso y sitio web público, conforme a la Ley Orgánica de Protección de Datos Personales del Ecuador (LOPDP).',
            'Canal de atención para consultas y ejercicio de derechos ARCO+: recepción de la sede principal o correo electrónico privacidad@friendsfitness.ec (plazo legal de respuesta: hasta 15 días).',
        ],
    },
    {
        title: '2. Datos Personales que Recopilamos',
        paragraphs: ['Recopilamos únicamente los datos estrictamente necesarios según la relación contractual o las funcionalidades opcionales que autorice el titular:'],
        bullets: [
            'Datos identificativos y de contacto: nombre completo, número de cédula/documento, correo electrónico (opcional), teléfono (opcional) y fecha de nacimiento (opcional).',
            'Datos de membresía y facturación: plan contratado, vigencia, sucursal, método de pago e historial de pagos y asistencias.',
            'Datos biométricos (categoría especial — Art. 25 LOPDP, estrictamente opcional): fotografía frontal y descriptor matemático facial (vector numérico) únicamente si el titular otorga consentimiento libre, expreso y separado.',
            'Datos del representante legal (Art. 21 LOPDP): nombre completo, número de cédula y autorización expresa cuando el titular sea menor de 18 años.',
        ],
    },
    {
        title: '3. Finalidades y Bases Legitimadoras',
        paragraphs: ['Los datos se tratan exclusivamente para las siguientes finalidades:'],
        bullets: [
            'Gestión contractual de membresías, control de vigencia, cupos de ingreso y atención en recepción (Art. 7 num. 5 LOPDP — ejecución de contrato).',
            'Cumplimiento de obligaciones legales, contables y tributarias ante el Servicio de Rentas Internas — SRI (Art. 7 num. 2 LOPDP).',
            'Control de acceso ágil mediante reconocimiento facial en recepción (Art. 7 num. 1, Art. 8, 25 y 26 LOPDP — consentimiento expreso e independiente). El procesamiento facial se ejecuta localmente en el navegador del kiosco sin transmitir video a servidores externos de IA. Si el titular no autoriza el uso biométrico, puede adquirir y usar su membresía ingresando mediante su cédula.',
            'Análisis internos de mejora del servicio: los reportes asistidos por IA utilizan exclusivamente métricas estadísticas agregadas y anónimas (nunca nombres, cédulas ni correos).',
        ],
    },
    {
        title: '4. Menores de Edad (Art. 21 LOPDP)',
        paragraphs: [
            'Para el registro de personas menores de 18 años se requiere la identificación y autorización expresa de su representante legal. En ningún caso se registrarán datos biométricos faciales de menores de edad sin la autorización verificable de su representante legal.',
        ],
    },
    {
        title: '5. Encargados del Tratamiento y Transferencias Tecnológicas (Art. 56)',
        paragraphs: ['Para operar la plataforma tecnológica de forma segura, utilizamos proveedores de infraestructura en la nube con controles de seguridad y cifrado en tránsito:'],
        bullets: [
            'Supabase (alojamiento de base de datos PostgreSQL).',
            'Render (servidor API del sistema de membresías).',
            'Cloudinary (almacenamiento de fotografía de perfil, únicamente si se autoriza).',
            'Resend (envío de reportes operativos internos de cierre de caja).',
            'Vercel (alojamiento del sitio web público y panel web).',
        ],
    },
    {
        title: '6. Plazos de Conservación',
        paragraphs: ['Conservamos los datos únicamente durante el tiempo necesario para cada finalidad:'],
        bullets: [
            'Registros contables y de transacciones de pago: 7 años conforme a la normativa tributaria vigente en Ecuador (SRI).',
            'Datos biométricos (descriptor facial y fotografía): únicamente mientras la membresía esté activa y hasta un máximo de 12 meses de inactividad, o de manera inmediata cuando el titular solicite su revocación.',
            'Consultas del formulario web: únicamente durante el tiempo necesario para atender la solicitud.',
        ],
    },
    {
        title: '7. Derechos del Titular (ARCO+) y Autoridad de Control',
        paragraphs: [
            'Conforme a los artículos 13 al 20 de la LOPDP, todo titular puede ejercer gratuitamente sus derechos de Acceso, Rectificación y Actualización, Eliminación (anonimización respetando retención contable legal), Oposición, Portabilidad (exportación estructurada de sus datos), Suspensión y Revocación del consentimiento biométrico sin que ello afecte su membresía.',
            'Las solicitudes pueden presentarse en recepción o a través del canal de privacidad y serán atendidas dentro del plazo máximo de 15 días. Si considera que sus derechos no han sido atendidos adecuadamente, puede presentar un reclamo ante la Superintendencia de Protección de Datos Personales (SPDP) del Ecuador.',
        ],
    },
];
