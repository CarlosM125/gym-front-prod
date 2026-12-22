import React from 'react';

interface ErrorBoundaryState {
    hasError: boolean;
    errorMessage: string;
}

export default class ErrorBoundary extends React.Component<
    { children: React.ReactNode },
    ErrorBoundaryState
> {
    private reloadTimer: number | null = null;

    constructor(props: { children: React.ReactNode }) {
        super(props);
        this.state = { hasError: false, errorMessage: '' };
    }

    static getDerivedStateFromError(error: Error): ErrorBoundaryState {
        return {
            hasError: true,
            errorMessage: error?.message || 'Error inesperado en la interfaz',
        };
    }

    componentDidCatch(error: Error, info: React.ErrorInfo) {
        console.error('ErrorBoundary caught error:', error, info);
        // On /kiosk, automatically reload after 3 seconds so an unattended screen recovers on its own
        if (window.location.pathname.startsWith('/kiosk')) {
            this.reloadTimer = window.setTimeout(() => {
                window.location.reload();
            }, 3000);
        }
    }

    componentWillUnmount() {
        if (this.reloadTimer) {
            window.clearTimeout(this.reloadTimer);
        }
    }

    render() {
        if (this.state.hasError) {
            const isKiosk = window.location.pathname.startsWith('/kiosk');
            return (
                <div
                    style={{
                        minHeight: '100vh',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '24px',
                        textAlign: 'center',
                        backgroundColor: '#09090b',
                        color: '#ffffff',
                        fontFamily: 'Inter, system-ui, sans-serif',
                    }}
                >
                    <h2 style={{ margin: '0 0 10px 0', color: '#f87171' }}>
                        Se detectó un problema temporal en la pantalla
                    </h2>
                    <p style={{ margin: '0 0 18px 0', maxWidth: '460px', color: 'rgba(255,255,255,0.75)', fontSize: '0.95rem' }}>
                        {isKiosk
                            ? 'Recargando automáticamente la Pantalla Facial en unos segundos...'
                            : 'Si tienes el traductor automático o extensiones activas en este navegador, desactívalos para este sitio y recarga.'}
                    </p>
                    <button
                        onClick={() => window.location.reload()}
                        style={{
                            backgroundColor: '#d62020',
                            color: '#fff',
                            border: 'none',
                            padding: '12px 22px',
                            borderRadius: '8px',
                            fontWeight: 700,
                            fontSize: '0.95rem',
                            cursor: 'pointer',
                        }}
                    >
                        Recargar ahora
                    </button>
                </div>
            );
        }

        return this.props.children;
    }
}
