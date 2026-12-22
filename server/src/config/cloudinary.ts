import { v2 as cloudinary, type UploadApiOptions, type UploadApiResponse } from "cloudinary";

type CloudinaryResourceType = "image" | "raw";

const ensureConfigured = () => {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;

    if (!cloudName || !apiKey || !apiSecret) {
        throw new Error(
            "Faltan variables de Cloudinary (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET)."
        );
    }

    cloudinary.config({
        cloud_name: cloudName,
        api_key: apiKey,
        api_secret: apiSecret
    });
};

// Sube un Buffer (de multer.memoryStorage) directo a Cloudinary sin pasar por disco local
const uploadBufferToCloudinary = (
    buffer: Buffer,
    options: UploadApiOptions
): Promise<UploadApiResponse> => {
    ensureConfigured();

    return new Promise((resolve, reject) => {
        const uploadStream = cloudinary.uploader.upload_stream(options, (error, result) => {
            if (error || !result) {
                return reject(error || new Error("No se obtuvo respuesta de Cloudinary."));
            }
            resolve(result);
        });
        uploadStream.end(buffer);
    });
};

export const uploadProfilePictureToCloudinary = async (
    file: Express.Multer.File
): Promise<{ url: string; publicId: string }> => {
    const result = await uploadBufferToCloudinary(file.buffer, {
        folder: "edessio/avatars",
        resource_type: "image",
        transformation: [
            { width: 600, height: 600, crop: "limit" },
            { quality: "auto" }
        ]
    });

    return {
        url: result.secure_url,
        publicId: result.public_id
    };
};

export const uploadCvToCloudinary = async (
    file: Express.Multer.File
): Promise<{ url: string; publicId: string; resourceType: CloudinaryResourceType }> => {
    const isPdf = file.mimetype === "application/pdf";
    const resourceType: CloudinaryResourceType = isPdf ? "raw" : "image";
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e6)}`;

    const result = await uploadBufferToCloudinary(file.buffer, {
        folder: "edessio/cvs",
        resource_type: resourceType,
        // En recursos "raw", incluir .pdf en public_id hace que la URL final conserve la extensión
        public_id: isPdf ? `cv-${uniqueSuffix}.pdf` : `cv-${uniqueSuffix}`
    });

    return {
        url: result.secure_url,
        publicId: result.public_id,
        resourceType
    };
};

// Limpieza best-effort si falla guardar en MongoDB justo después de haber subido el archivo
export const deleteFromCloudinary = async (
    publicId: string,
    resourceType: CloudinaryResourceType = "image"
): Promise<void> => {
    try {
        ensureConfigured();
        await cloudinary.uploader.destroy(publicId, { resource_type: resourceType });
    } catch (err) {
        console.warn("No se pudo eliminar el archivo temporal en Cloudinary:", err);
    }
};