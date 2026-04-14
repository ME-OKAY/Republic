const CLOUDINARY_URL = 'https://api.cloudinary.com/v1_1/defiogzwk/upload';
const UPLOAD_PRESET = 'resume_preset';

export type CloudinaryResourceType = 'image' | 'video' | 'raw';

/**
 * Uploads a file to Cloudinary using a direct fetch POST.
 * @param uri The local file URI (e.g., from expo-image-picker)
 * @param resourceType The type of resource ('image', 'video', or 'raw' for text/others)
 * @returns The secure URL of the uploaded asset
 */
export async function uploadToCloudinary(uri: string, resourceType: CloudinaryResourceType = 'image'): Promise<string> {
  try {
    const formData = new FormData();
    
    // For React Native, we need to handle the file object correctly
    const fileToUpload = {
      uri,
      type: resourceType === 'image' ? 'image/jpeg' : resourceType === 'video' ? 'video/mp4' : 'application/octet-stream',
      name: `upload_${Date.now()}.${resourceType === 'image' ? 'jpg' : resourceType === 'video' ? 'mp4' : 'txt'}`,
    };

    // @ts-ignore - FormData.append expects string or Blob, but RN uses object for files
    formData.append('file', fileToUpload);
    formData.append('upload_preset', UPLOAD_PRESET);
    formData.append('cloud_name', 'defiogzwk');

    const response = await fetch(CLOUDINARY_URL, {
      method: 'POST',
      body: formData,
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'multipart/form-data',
      },
    });

    const data = await response.json();

    if (data.error) {
      console.error('Cloudinary Upload Error:', data.error);
      throw new Error(data.error.message || 'Cloudinary upload failed');
    }

    return data.secure_url;
  } catch (error) {
    console.error('Cloudinary Upload Utils Error:', error);
    throw error;
  }
}
