/** Web: the text of a picked file. */
export async function readTextFile(asset: { uri: string; file?: File }): Promise<string> {
  return asset.file ? asset.file.text() : (await fetch(asset.uri)).text();
}
