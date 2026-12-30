import { File } from 'expo-file-system';

/** Native: the text of a picked file. */
export const readTextFile = (asset: { uri: string }): Promise<string> => new File(asset.uri).text();
