<?php
namespace App;
class Kernel extends \Symfony\Component\HttpKernel\Kernel {
    use \Symfony\Bundle\FrameworkBundle\Kernel\MicroKernelTrait;
    public function registerBundles(): iterable {
        yield new \Symfony\Bundle\FrameworkBundle\FrameworkBundle();
        yield new \Sillbeam\Core\SillbeamCoreBundle();
    }
}
