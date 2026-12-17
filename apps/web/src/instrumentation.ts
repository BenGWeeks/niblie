export async function register(){
 if(process.env.NEXT_RUNTIME==="nodejs"){
  const {startPhotoCleanup}=await import("./lib/photo-cleanup");
  startPhotoCleanup();
 }
}
