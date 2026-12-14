import { useState } from "react";

export interface ButtonProps {
  label: string;
}

export function Button({ label }: ButtonProps) {
  const [n, setN] = useState(0);
  return (
    <button type="button" className="btn" onClick={() => setN((v) => v + 1)}>
      {label}: {n}
    </button>
  );
}
