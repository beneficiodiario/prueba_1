/** Inmueble de la persona: lo que vale, lo que se debe y lo que renta (`src/features/property`). */
export interface Property {
  id: string;
  userId: string;
  name: string;
  currency: string;
  createdAt: number;
  updatedAt: number;
}
