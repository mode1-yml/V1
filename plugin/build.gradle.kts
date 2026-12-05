plugins { java }

group = "com.partygames"
version = "1.0.0"

repositories {
    mavenLocal()          // locally built paper-api (sandbox without repo.papermc.io)
    mavenCentral()
    maven("https://repo.papermc.io/repository/maven-public/")
    maven("https://libraries.minecraft.net")
}

val paperApi = (findProperty("paperApi") as String?) ?: "26.3-local"

dependencies {
    compileOnly("io.papermc.paper:paper-api:$paperApi")
}

java { toolchain.languageVersion.set(JavaLanguageVersion.of(21)) }

tasks.withType<JavaCompile> {
    options.encoding = "UTF-8"
    options.release.set(21)
    options.compilerArgs.addAll(listOf("-Xlint:-deprecation", "-Xlint:-removal"))
}

tasks.processResources {
    filesMatching("plugin.yml") { expand("version" to project.version) }
}

tasks.jar { archiveFileName.set("PartyGames.jar") }
