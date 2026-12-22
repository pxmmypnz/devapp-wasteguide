"""Where report photos are kept.

Default: a folder next to the database (app/data/reports). Set S3_BUCKET to keep them in an S3-compatible
bucket instead, e.g. Supabase Storage (S3 protocol) or AWS S3. Photos stay private either way: the server
reads them and serves them to staff only, so the bucket never needs to be public.

Environment (S3 only):
  S3_BUCKET               bucket name (setting it turns S3 on)
  S3_ENDPOINT_URL         e.g. https://<project-ref>.supabase.co/storage/v1/s3   (leave empty for AWS S3)
  S3_REGION               the bucket's region (Supabase: the project region)
  S3_ACCESS_KEY_ID        access key for the bucket. Leave empty to use the EC2 instance role instead.
  S3_SECRET_ACCESS_KEY    the matching secret
  S3_PREFIX               folder inside the bucket (default "reports/")
"""
import os

from ..core.config import DB_PATH

LOCAL_DIR = os.path.join(os.path.dirname(DB_PATH), "reports")   # next to the database (app/data/reports)


class LocalPhotos:
    def put(self, name, data):
        os.makedirs(LOCAL_DIR, exist_ok=True)
        with open(os.path.join(LOCAL_DIR, name), "wb") as f:
            f.write(data)

    def get(self, name):
        """The photo's bytes. Raises FileNotFoundError if it is missing."""
        with open(os.path.join(LOCAL_DIR, os.path.basename(name)), "rb") as f:
            return f.read()


class S3Photos:
    """client is a boto3 S3 client (or anything with put_object and get_object, for tests)."""

    def __init__(self, client, bucket, prefix="reports/"):
        self.client, self.bucket, self.prefix = client, bucket, prefix

    def put(self, name, data):
        self.client.put_object(Bucket=self.bucket, Key=self.prefix + os.path.basename(name), Body=data,
                              ContentType="image/jpeg")

    def get(self, name):
        try:
            obj = self.client.get_object(Bucket=self.bucket, Key=self.prefix + os.path.basename(name))
        except Exception as e:   # boto3 raises ClientError; its code says whether the photo is missing
            code = str(getattr(e, "response", {}).get("Error", {}).get("Code", ""))
            if code in ("NoSuchKey", "404", "NotFound"):
                raise FileNotFoundError(name) from e
            raise
        return obj["Body"].read()


def _from_env():
    bucket = os.environ.get("S3_BUCKET")
    if not bucket:
        return LocalPhotos()
    import boto3                                  # imported only when S3 is used, so local runs need no boto3
    from botocore.config import Config
    client = boto3.client(
        "s3",
        endpoint_url=os.environ.get("S3_ENDPOINT_URL") or None,
        region_name=os.environ.get("S3_REGION") or None,
        aws_access_key_id=os.environ.get("S3_ACCESS_KEY_ID") or None,       # None: use the instance role
        aws_secret_access_key=os.environ.get("S3_SECRET_ACCESS_KEY") or None,
        config=Config(s3={"addressing_style": "path"}),                    # Supabase expects path-style URLs
    )
    return S3Photos(client, bucket, os.environ.get("S3_PREFIX") or "reports/")


photos = _from_env()
