let blackBoxSink = 0;

export function _profile_resolve_files() {
	blackBoxProfile();
}

export function _profile_read_file() {
	blackBoxProfile();
}

export function _profile_parse_content() {
	blackBoxProfile();
}

export function blackBoxProfile() {
	blackBoxSink = Bun.nanoseconds() ^ blackBoxSink;
}
