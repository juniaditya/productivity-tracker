import { Check } from "lucide-react";
import { colorPresets } from "@/lib/constants";
import { textColor } from "@/lib/format";

export function ColorPicker({ value, onChange }: { value: string; onChange: (color: string) => void }) {
  return (
    <div role="group" aria-label="Warna">
      <p className="text-xs font-medium">Warna</p>
      <div className="mt-1.5 grid grid-cols-8 gap-1">
        {colorPresets.map((color, index) => (
          <button key={color} type="button" aria-label={`Warna ${index + 1}`} aria-pressed={value === color} onClick={() => onChange(color)} className="grid h-11 place-items-center rounded-lg focus-visible:outline-2 focus-visible:outline-primary">
            <span className={`grid size-8 place-items-center rounded-full ${value === color ? "ring-2 ring-foreground ring-offset-2 ring-offset-card" : ""}`} style={{ background: color, color: textColor(color) }}>{value === color ? <Check className="size-4" aria-hidden="true" /> : null}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
