import type { FC } from 'react';

interface KpiCardProps {
  label: string;
  value: string | number;
  subtext?: string;
  badge?: string;
  badgeType?: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
  accentColor?: string;
}

export const KpiCard: FC<KpiCardProps> = ({
  label,
  value,
  subtext,
  badge,
  badgeType = 'info',
  accentColor,
}) => {
  return (
    <div
      className="kpi-card"
      style={accentColor ? { borderTop: `3px solid ${accentColor}` } : {}}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <span className="kpi-label">{label}</span>
        {badge && <span className={`badge badge-${badgeType}`}>{badge}</span>}
      </div>
      <div className="kpi-value">{value}</div>
      {subtext && <div className="kpi-subtext">{subtext}</div>}
    </div>
  );
};
