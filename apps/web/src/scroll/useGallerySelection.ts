import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { readGalleryImage, type GalleryImage } from "./galleryImageFlight";

// The preview gets one browser history entry. Keep DOM references local to
// this work, and share the underlying page's scroll position with the preview.
export function useGallerySelection(exhibitId: string | undefined) {
  const location = useLocation();
  const navigate = useNavigate();
  const [photo, setPhoto] = useState<{
    work: string | undefined;
    parent: string;
    image: GalleryImage;
  } | null>(null);
  if (photo && photo.work !== exhibitId) setPhoto(null);
  const selection = photo && photo.work === exhibitId && location.state?.imageParent === photo.parent
    ? photo.image : null;
  const openImage = (button: HTMLButtonElement) => {
    const parent = location.key;
    const { pathname, search, hash } = location;
    setPhoto({ work: exhibitId, parent, image: readGalleryImage(button) });
    navigate({ pathname, search, hash }, {
      state: { ...location.state, imageParent: parent },
      preventScrollReset: true,
    });
  };
  return { selection, openImage, closeImage: () => navigate(-1) };
}
