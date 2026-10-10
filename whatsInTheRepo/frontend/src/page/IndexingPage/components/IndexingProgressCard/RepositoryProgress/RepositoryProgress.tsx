import "./RepositoryProgress.scss";

interface RepositoryProgressProps {
  message: string;
  progress: number;
}

export function RepositoryProgress({
  message,
  progress,
}: RepositoryProgressProps) {
  return (
    <>
      <div
        aria-label={`Repository initialization progress: ${progress} percent`}
        aria-valuemax={100}
        aria-valuemin={0}
        aria-valuenow={progress}
        className="rmProgressTrack"
        role="progressbar"
      >
        <span style={{ width: `${progress}%` }} />
      </div>
      <div className="rmProgressSummary">
        <strong>{progress}%</strong>
        <span>{message}</span>
      </div>
    </>
  );
}
