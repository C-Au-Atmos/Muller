import { type ButtonHTMLAttributes, type CSSProperties } from "react";

interface SpecularButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  radius?: number;
  tint?: string;
  textColor?: string;
  lineColor?: string;
  baseColor?: string;
  thickness?: number;
  compact?: boolean;
}

type SpecularStyle = CSSProperties & {
  "--specular-radius": string;
  "--specular-tint": string;
  "--specular-text": string;
  "--specular-line": string;
  "--specular-base": string;
  "--specular-thickness": string;
};

export function SpecularButton({
  radius = 8,
  tint = "var(--surface-2)",
  textColor = "var(--text-secondary)",
  lineColor = "var(--accent)",
  baseColor = "var(--border-strong)",
  thickness = 1,
  compact = false,
  className = "",
  style,
  children,
  ...props
}: SpecularButtonProps) {
  const variables: SpecularStyle = {
    "--specular-radius": `${radius}px`,
    "--specular-tint": tint,
    "--specular-text": textColor,
    "--specular-line": lineColor,
    "--specular-base": baseColor,
    "--specular-thickness": `${thickness}px`,
    ...style,
  };
  return (
    <button
      {...props}
      className={`specular-button${compact ? " is-compact" : ""}${className ? ` ${className}` : ""}`}
      style={variables}
    >
      <span className="specular-button__label">{children}</span>
    </button>
  );
}
