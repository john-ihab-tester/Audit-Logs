import { getSeverityBadge } from './utils';

export default function SeverityBadge({ level }) {
  const { cls, label } = getSeverityBadge(level);
  return (
    <span className={`badge ${cls}`}>
      <span className="badge-dot" />
      {label}
    </span>
  );
}
