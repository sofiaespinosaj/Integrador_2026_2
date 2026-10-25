import { useState, useEffect, useRef, type FC } from 'react';
import { MapPin, Search, Loader2, CheckCircle2 } from 'lucide-react';
import { buscarDireccionesMapbox, type SugerenciaDireccionMapbox } from '../services/mapbox.service';

interface Props {
  valor: string;
  onChange: (direccion: string, coordenadas?: { latitud: number; longitud: number }) => void;
  coordenadas?: { latitud?: number | null; longitud?: number | null };
  placeholder?: string;
  required?: boolean;
}

export const MapboxDireccionInput: FC<Props> = ({
  valor,
  onChange,
  coordenadas,
  placeholder = 'Escribe la dirección en Manizales (ej: Carrera 23 # 45-67)',
  required = false,
}) => {
  const [sugerencias, setSugerencias] = useState<SugerenciaDireccionMapbox[]>([]);
  const [buscando, setBuscando] = useState<boolean>(false);
  const [mostrarMenu, setMostrarMenu] = useState<boolean>(false);
  const [fijadoConMapbox, setFijadoConMapbox] = useState<boolean>(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Cerrar dropdown si se hace clic afuera
  useEffect(() => {
    const handleClickAfuera = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setMostrarMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickAfuera);
    return () => document.removeEventListener('mousedown', handleClickAfuera);
  }, []);

  const handleInputChange = (texto: string) => {
    onChange(texto);
    setFijadoConMapbox(false);

    if (timerRef.current) clearTimeout(timerRef.current);

    if (texto.trim().length < 3) {
      setSugerencias([]);
      setMostrarMenu(false);
      setBuscando(false);
      return;
    }

    setBuscando(true);
    timerRef.current = setTimeout(async () => {
      try {
        const res = await buscarDireccionesMapbox(texto);
        setSugerencias(res);
        setMostrarMenu(res.length > 0);
      } catch {
        setSugerencias([]);
      } finally {
        setBuscando(false);
      }
    }, 300);
  };

  const seleccionarSugerencia = (sug: SugerenciaDireccionMapbox) => {
    onChange(sug.direccion, sug.coordenadas);
    setSugerencias([]);
    setMostrarMenu(false);
    setFijadoConMapbox(true);
  };

  return (
    <div ref={containerRef} style={{ position: 'relative', width: '100%' }}>
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
        <input
          type="text"
          required={required}
          className="input-field"
          style={{
            paddingRight: '36px',
            borderColor: fijadoConMapbox ? 'var(--primary)' : undefined,
          }}
          placeholder={placeholder}
          value={valor}
          onChange={(e) => handleInputChange(e.target.value)}
          onFocus={() => {
            if (sugerencias.length > 0) setMostrarMenu(true);
          }}
        />
        <div
          style={{
            position: 'absolute',
            right: '10px',
            display: 'flex',
            alignItems: 'center',
            color: 'var(--text-sub)',
            pointerEvents: 'none',
          }}
        >
          {buscando ? (
            <Loader2 size={16} className="animate-spin" color="var(--primary)" />
          ) : fijadoConMapbox ? (
            <CheckCircle2 size={16} color="#10b981" />
          ) : (
            <Search size={16} />
          )}
        </div>
      </div>

      {/* Indicador de coordenadas capturadas */}
      {coordenadas?.latitud != null && coordenadas?.longitud != null && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            fontSize: '11px',
            color: fijadoConMapbox ? '#10b981' : 'var(--text-sub)',
            marginTop: '4px',
          }}
        >
          <MapPin size={12} color={fijadoConMapbox ? '#10b981' : 'var(--text-sub)'} />
          <span>
            {fijadoConMapbox ? 'Ubicación verificada en Mapbox: ' : 'Coordenadas: '}
            {coordenadas.latitud.toFixed(4)}, {coordenadas.longitud.toFixed(4)}
          </span>
        </div>
      )}

      {/* Menú de sugerencias desplegable */}
      {mostrarMenu && sugerencias.length > 0 && (
        <ul
          style={{
            position: 'absolute',
            top: '100%',
            left: 0,
            right: 0,
            backgroundColor: 'var(--bg-card, #ffffff)',
            border: '1px solid var(--border-color, #e2e8f0)',
            borderRadius: '10px',
            boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
            marginTop: '4px',
            padding: '6px 0',
            listStyle: 'none',
            zIndex: 1000,
            maxHeight: '220px',
            overflowY: 'auto',
          }}
        >
          {sugerencias.map((sug) => (
            <li
              key={sug.id}
              onClick={() => seleccionarSugerencia(sug)}
              style={{
                padding: '9px 14px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '10px',
                borderBottom: '1px solid rgba(0,0,0,0.04)',
                transition: 'background-color 0.15s ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = 'var(--primary-subtle, rgba(59, 130, 246, 0.08))';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent';
              }}
            >
              <MapPin size={16} color="var(--primary)" style={{ marginTop: '2px', flexShrink: 0 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main, #1e293b)' }}>
                  {sug.direccion}
                </div>
                {sug.barrio && (
                  <div style={{ fontSize: '11px', color: 'var(--text-sub, #64748b)', marginTop: '1px' }}>
                    {sug.barrio} {sug.enManizales ? '· Manizales' : ''}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
