"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { Sun, Moon, LogOut } from "lucide-react";

export default function Header() {
  const pathname = usePathname();

  const [theme, setTheme] = useState<"light" | "dark">("light");

  useEffect(() => {
    // ThemeProvider may have applied the system theme; show the real one.
    if (document.documentElement.getAttribute("data-theme") === "dark") {
      setTheme("dark");
    }
  }, []);

  const toggleTheme = () => {
    const newTheme = theme === "dark" ? "light" : "dark";
    setTheme(newTheme);

    if (newTheme === "dark") {
      document.documentElement.setAttribute("data-theme", "dark");
    } else {
      document.documentElement.removeAttribute("data-theme");
    }

    localStorage.setItem("theme", newTheme);
  };

  const linkClass = (path: string) =>
    `text-sm transition ${
    pathname === path || pathname.startsWith(path + "/")
      ? "text-foreground font-medium"
      : "text-zinc-500 dark:text-zinc-400 hover:text-foreground"
    }`;

  return (
    <header className="border-b border-zinc-200 dark:border-zinc-800 bg-background">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        <Link href="/day" className="hidden sm:inline text-sm font-semibold tracking-tight">
        Nutrition Tracker
        </Link>

        <nav className="flex items-center gap-2 min-[400px]:gap-3 sm:gap-6 w-full sm:w-auto">
          <Link href="/day" className={linkClass("/day")}>
            Today
          </Link>
          <Link
            href="/products"
            className={linkClass("/products")}
          >
            Products
          </Link>
          <Link
            href="/workouts"
            className={linkClass("/workouts")}
          >
            Workouts
          </Link>
          <Link
            href="/notes"
            className={linkClass("/notes")}
          >
            Notes
          </Link>
          <Link
            href="/profile"
            className={linkClass("/profile")}
          >
            Profile
          </Link>
          <button
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="ml-auto sm:ml-0 p-1.5 rounded-md text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
          >
            {theme === "dark" ? (
              <Sun size={16} />
            ) : (
              <Moon size={16} />
            )}
          </button>
          <button
            onClick={async () => {
              const confirmed = confirm("Are you sure you want to log out?");
              if (!confirmed) return;

              await supabase.auth.signOut();
              location.href = "/login";
            }}
            aria-label="Log out"
            title="Log out"
            className="p-1.5 rounded-md text-zinc-500 dark:text-zinc-400 hover:text-foreground hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
          >
            <LogOut size={16} />
          </button>
        </nav>
      </div>
    </header>
  );
}