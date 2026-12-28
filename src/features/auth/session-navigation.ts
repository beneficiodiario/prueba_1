/**
 * Va a `path` cargando la página entera: es como se cambia de pantalla al entrar o salir de una cuenta.
 * El router de Next recuerda cinco minutos a dónde lleva cada dirección y `router.refresh()` no lo borra, así que
 * lo que se precargó sin sesión («/app» acaba en «/login») dejaba la pantalla en blanco justo después de entrar.
 * De paso se olvida lo que hubiera en memoria de la cuenta anterior.
 */
export function goToWithNewSession(path: string): void {
  window.location.replace(path);
}
