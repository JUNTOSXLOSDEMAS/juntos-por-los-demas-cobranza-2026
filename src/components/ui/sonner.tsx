"use client"

import { Toaster as Sonner } from "sonner"

// avisos del sistema: aparecen arriba, en verde si salio bien y en rojo si hubo un problema
function Toaster() {
  return <Sonner position="top-center" richColors closeButton duration={4500} />
}

export { Toaster }
