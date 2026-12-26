// A computer without FFmpeg uses the copy setup fetched. It goes last on PATH, so an installed FFmpeg always comes first.
import os from "node:os";
import path from "node:path";
export const FF_DIR = path.join(process.env.SHORTS_MAKER_HOME || path.join(os.homedir(), ".shorts-maker"), "bin");
if (!String(process.env.PATH).split(path.delimiter).includes(FF_DIR)) process.env.PATH = `${process.env.PATH}${path.delimiter}${FF_DIR}`;
