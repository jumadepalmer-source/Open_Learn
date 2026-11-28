"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Camera, X } from "lucide-react";
import UserAvatar from "./UserAvatar";
import { Button, useToast } from "./ui";
export default function ProfilePhotoPicker({
  user,
  file,
  onChange,
  disabled = false,
}) {
  const [preview, setPreview] = useState(null),
    input = useRef(null),
    id = useId(),
    toast = useToast();
  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return (
    <div className="profile-photo-picker">
      <div className="profile-photo-picker-image">
        {preview ? (
          <img src={preview} alt="Selected profile photo preview" />
        ) : (
          <UserAvatar user={user || { name: "Your photo" }} size={66} />
        )}
      </div>
      <div>
        <label htmlFor={id}>
          Profile photo <span>(optional)</span>
        </label>
        <p>JPEG, PNG, or WebP · up to 3 MB</p>
        <div className="profile-photo-picker-actions">
          <input
            id={id}
            ref={input}
            aria-label="Profile photo"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={disabled}
            className="sr-only"
            onChange={(event) => {
              const next = event.target.files?.[0];
              event.target.value = "";
              if (!next) return;
              if (
                !["image/jpeg", "image/png", "image/webp"].includes(
                  next.type,
                ) ||
                next.size > 3 * 1024 * 1024
              ) {
                toast.error("Choose a JPEG, PNG, or WebP photo up to 3 MB.");
                return;
              }
              onChange(next);
            }}
          />
          <Button
            type="button"
            variant="secondary"
            disabled={disabled}
            onClick={() => input.current?.click()}
          >
            <Camera size={14} />
            {file || user?.avatarUrl
              ? "Choose another photo"
              : "Choose a photo"}
          </Button>
          {file && (
            <button
              type="button"
              className="icon-button"
              aria-label="Discard selected photo"
              disabled={disabled}
              onClick={() => onChange(null)}
            >
              <X size={15} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
