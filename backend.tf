terraform {
  backend "s3" {
    bucket       = "inagaki-tfbackend"
    key          = "lunch-map"
    region       = "us-east-1"
    profile      = "default"
    use_lockfile = true
  }
}
