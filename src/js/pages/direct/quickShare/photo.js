const WIDTH = 1080;
const RATIO = 9 / 16;
const QUALITY = 0.86;
const BLUR_WIDTH = 27;
const BLUR_HEIGHT = 48;

function crop(width, height) {
    const cropWidth = Math.min(width, height * RATIO);
    const cropHeight = cropWidth / RATIO;

    return [(width - cropWidth) / 2, (height - cropHeight) / 2, cropWidth, cropHeight];
}

export async function createPhoto(source, sourceWidth, sourceHeight, mirrored) {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    const area = crop(sourceWidth, sourceHeight);

    canvas.width = WIDTH;
    canvas.height = Math.round(WIDTH / RATIO);

    if (mirrored) {
        context.translate(canvas.width, 0);
        context.scale(-1, 1);
    }

    context.drawImage(source, ...area, 0, 0, canvas.width, canvas.height);

    const small = document.createElement("canvas");
    small.width = BLUR_WIDTH;
    small.height = BLUR_HEIGHT;
    small.getContext("2d").drawImage(canvas, 0, 0, BLUR_WIDTH, BLUR_HEIGHT);

    const blob = await new Promise((resolve, reject) => {
        canvas.toBlob(result => result ? resolve(result) : reject(new Error("photo")), "image/jpeg", QUALITY);
    });

    return { blob, blur: small.toDataURL("image/jpeg", 0.5) };
}
