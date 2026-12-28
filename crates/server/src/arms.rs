//! What the guns and missiles of all fights here are like, if whoever runs the server
//! wants them other than they come.
use combat::arms::Arms;
use std::fs;

/// From JSON as it is or from a file of it, neither of which has to be there. An error says
/// what to put right.
pub fn read(json: Option<&str>, file: Option<&str>) -> Result<Arms, String> {
    // Compose hands on an empty one for what is not set
    let [json, file] = [json, file].map(|setting| setting.filter(|text| !text.trim().is_empty()));

    let (name, json) = match (json, file) {
        (None, None) => return Ok(Arms::default()),
        (Some(_), Some(_)) => return Err("set ARMS or ARMS_FILE, not both".into()),
        (Some(json), None) => ("ARMS", json.to_owned()),
        (None, Some(path)) => {
            let json = fs::read_to_string(path)
                .map_err(|error| format!("ARMS_FILE: cannot read {path}: {error}"))?;

            ("ARMS_FILE", json)
        }
    };

    serde_json::from_str(&json).map_err(|error| format!("{name}: {error}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_either_and_says_what_is_wrong() {
        let json = r#"{ "shortRange": { "mostLoadFactor": 60 } }"#;
        let path = std::env::temp_dir().join(format!("portfolio-arms-{}.json", std::process::id()));
        let path = path.to_str().unwrap();
        fs::write(path, json).unwrap();
        let from_file = read(Some(""), Some(path));
        fs::remove_file(path).unwrap();

        assert_eq!(from_file.as_ref().unwrap().short_range.most_load_factor, 60.0);
        assert_eq!(read(Some(json), None), from_file);
        assert_eq!(read(None, Some(" ")), Ok(Arms::default()));

        let bad = r#"{ "shortRange": { "mostLoadFactor": 900 } }"#;
        let wrong = "ARMS: shortRange.mostLoadFactor must be between 5 and 80, not 900";
        assert_eq!(read(Some(bad), None), Err(wrong.into()));
        assert!(read(Some(json), Some(path)).is_err_and(|error| error.contains("not both")));
        assert!(read(None, Some(path)).is_err_and(|error| error.contains("cannot read")));
    }
}
