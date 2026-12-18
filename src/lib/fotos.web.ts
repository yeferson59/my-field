// Solo para ver la app en el navegador durante el desarrollo: la foto va dentro de la base.
export async function guardarFoto(_id: string, foto: { uri: string }): Promise<string> {
  const blob = await (await fetch(foto.uri)).blob();
  return new Promise((resolver, rechazar) => {
    const lector = new FileReader();
    lector.onload = () => resolver(lector.result as string);
    lector.onerror = () => rechazar(lector.error);
    lector.readAsDataURL(blob);
  });
}

export const uriFoto = (archivo: string): string => archivo;
