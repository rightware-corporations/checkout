"use client";
import { useEffect, useState } from "react";
export default function PhotoInput({current}) {
  const [preview, setPreview] = useState("");
  const [removed, setRemoved] = useState(false);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const src = removed ? "" : preview || current;
  return <div>
    <label>Fotografia do produto
      <input name="photo" type="file" accept="image/jpeg,image/png,image/webp"
        onChange={e => {
          const file = e.target.files?.[0];
          if (file && file.size > 4*1024*1024) {
            e.target.setCustomValidity("Selecciona uma fotografia até 4 MB.");
            setPreview("");
          } else {
            e.target.setCustomValidity("");
            setPreview(file ? URL.createObjectURL(file) : "");
            if (file) setRemoved(false);
          }
        }}/>
    </label>
    <small>JPEG, PNG ou WebP · máximo 4 MB</small>
    {src && <img src={src} alt="Pré-visualização" referrerPolicy="no-referrer" style={{display:"block",maxWidth:"100%",maxHeight:180,objectFit:"contain"}}/>}
    {current && <label><input type="checkbox" name="removePhoto" value="yes"
      checked={removed} onChange={e => setRemoved(e.target.checked)} disabled={!!preview}/> Remover fotografia actual</label>}
  </div>;
}
