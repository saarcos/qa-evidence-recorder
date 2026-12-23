import { IconButton } from "./IconButton";

interface ScreenBarProps {
  title: string;
  onBack: () => void;
}

export function ScreenBar({ title, onBack }: ScreenBarProps) {
  return (
    <header className="screen-bar">
      <IconButton icon="back" label="Back" onClick={onBack} />
      <h1>{title}</h1>
    </header>
  );
}
