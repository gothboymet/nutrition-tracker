type Props = {
  children: React.ReactNode;
  onClick?: () => void;
  variant?: "primary" | "secondary" | "ghost";
  className?: string;
  disabled?: boolean;
  ariaLabel?: string;
};

export default function Button({
  children,
  onClick,
  variant = "secondary",
  className = "",
  disabled = false,
  ariaLabel,
}: Props) {
  const base =
    "px-3 py-1.5 text-sm rounded-lg transition-colors duration-150 disabled:opacity-50 disabled:cursor-wait";

  const variants = {
    primary:
      "bg-foreground text-background hover:opacity-90",

    secondary:
      `
      border border-zinc-300 dark:border-zinc-700
      bg-background
      hover:bg-zinc-100 dark:hover:bg-zinc-800
      `,

    ghost:
      `
      hover:bg-zinc-100
      dark:hover:bg-zinc-800
      `,
  };

  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      title={ariaLabel}
      className={`${base} ${variants[variant]} ${className}`}
    >
      {children}
    </button>
  );
}