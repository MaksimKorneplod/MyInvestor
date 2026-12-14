export default function Trajectory({ className = '' }) {
  return <div className={`trajectory ${className}`} aria-hidden="true">
    <i className="trajectory-grid" />
    <i className="trajectory-line" />
  </div>
}
