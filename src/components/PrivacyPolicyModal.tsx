import { ShieldCheck, X } from 'lucide-react';
import {
    PRIVACY_POLICY_SECTIONS,
    PRIVACY_POLICY_UPDATED,
    PRIVACY_POLICY_VERSION,
} from '../constants/privacyPolicy';

interface PrivacyPolicyModalProps {
    isOpen: boolean;
    onClose: () => void;
}

export default function PrivacyPolicyModal({ isOpen, onClose }: PrivacyPolicyModalProps) {
    if (!isOpen) return null;

    return (
        <div
            style={{
                position: 'fixed',
                inset: 0,
                backgroundColor: 'rgba(0,0,0,0.6)',
                zIndex: 1500,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '16px',
            }}
            onClick={onClose}
        >
            <div
                className="card"
                style={{
                    width: '100%',
                    maxWidth: '720px',
                    maxHeight: '88vh',
                    margin: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    padding: '24px',
                }}
                onClick={(e) => e.stopPropagation()}
            >
                <div
                    className="flex-between"
                    style={{
                        paddingBottom: '14px',
                        marginBottom: '14px',
                        borderBottom: '1px solid var(--border-color)',
                        gap: '12px',
                    }}
                >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <ShieldCheck size={24} color="var(--primary-color)" />
                        <div>
                            <h3 style={{ margin: 0 }}>Política de Privacidad y Protección de Datos (LOPDP)</h3>
                            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                Gym Friends Fitness • Versión {PRIVACY_POLICY_VERSION} • Actualización: {PRIVACY_POLICY_UPDATED}
                            </span>
                        </div>
                    </div>
                    <button
                        type="button"
                        className="btn-outline"
                        style={{ border: 'none', padding: '4px' }}
                        onClick={onClose}
                        aria-label="Cerrar política de privacidad"
                    >
                        <X size={20} />
                    </button>
                </div>

                <div style={{ overflowY: 'auto', flex: 1, paddingRight: '8px', lineHeight: 1.6, fontSize: '0.92rem' }}>
                    {PRIVACY_POLICY_SECTIONS.map((section) => (
                        <section key={section.title} style={{ marginBottom: '18px' }}>
                            <h4 style={{ margin: '0 0 8px 0', color: 'var(--text-main)', fontSize: '1rem' }}>
                                {section.title}
                            </h4>
                            {section.paragraphs.map((p, idx) => (
                                <p key={idx} style={{ margin: '0 0 8px 0', color: 'var(--text-muted)' }}>
                                    {p}
                                </p>
                            ))}
                            {section.bullets && (
                                <ul style={{ margin: '6px 0 0 18px', padding: 0, color: 'var(--text-muted)' }}>
                                    {section.bullets.map((b, idx) => (
                                        <li key={idx} style={{ marginBottom: '6px' }}>
                                            {b}
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </section>
                    ))}
                </div>

                <div
                    style={{
                        paddingTop: '14px',
                        marginTop: '14px',
                        borderTop: '1px solid var(--border-color)',
                        display: 'flex',
                        justifyContent: 'flex-end',
                    }}
                >
                    <button type="button" className="btn-primary" onClick={onClose}>
                        Entendido
                    </button>
                </div>
            </div>
        </div>
    );
}
